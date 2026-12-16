"""Internal one-to-one chat.

Who may message whom:
* admins and employees: each other, any time;
* applicants: any admin; an employee only after that employee has written to them first (they can then reply);
* admins: anyone, whatever their account status (an inactive person reads it once they can sign in);
* employees: applicants of the openings they are assigned to.
Applicants never chat with each other.
"""

from sqlalchemy import case, func, or_, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import AccountStatus, ChatConversation, ChatMessage, JobApplication, Role, User
from app.models.base import utcnow
from app.schemas.chat import ChatConversationOut, ChatMessageOut, ChatPerson
from app.services import access

STAFF = (Role.ADMIN, Role.EMPLOYEE)


def _pair(a: int, b: int) -> tuple[int, int]:
    return (a, b) if a < b else (b, a)


def find_conversation(db: Session, a: int, b: int) -> ChatConversation | None:
    x, y = _pair(a, b)
    return db.scalar(select(ChatConversation).where(ChatConversation.user_a_id == x, ChatConversation.user_b_id == y))


def _applicant_in_scope(db: Session, employee: User, applicant_id: int) -> bool:
    scope = access.staff_scope(db, employee) or []
    if not scope:
        return False
    from app.models import CandidateProfile

    return db.scalar(
        select(JobApplication.id).join(CandidateProfile, CandidateProfile.id == JobApplication.candidate_id)
        .where(CandidateProfile.user_id == applicant_id, JobApplication.opening_id.in_(scope)).limit(1)
    ) is not None


def reply_block(db: Session, sender: User, other: User) -> str | None:
    """None when `sender` may write to `other`, else the reason in plain words."""
    if sender.id == other.id:
        return "You cannot message yourself."
    if sender.role == Role.ADMIN and sender.status == AccountStatus.ACTIVE:
        return None
    if other.status != AccountStatus.ACTIVE or sender.status != AccountStatus.ACTIVE:
        return "This person's account is not active."
    roles = {sender.role, other.role}
    if roles == {Role.APPLICANT}:
        return "Applicants cannot message each other."
    if Role.APPLICANT not in roles:
        return None  # staff with staff
    applicant, staff = (sender, other) if sender.role == Role.APPLICANT else (other, sender)
    if staff.role == Role.ADMIN:
        return None
    conv = find_conversation(db, sender.id, other.id)
    if sender.role == Role.APPLICANT:
        spoke = conv is not None and db.scalar(select(ChatMessage.id).where(ChatMessage.conversation_id == conv.id, ChatMessage.sender_id == staff.id).limit(1)) is not None
        return None if spoke else "You can reply once this employee has messaged you. Until then, message an admin."
    if conv is not None or _applicant_in_scope(db, sender, applicant.id):
        return None
    return "You can message applicants of the openings you are assigned to."


def send(db: Session, sender: User, recipient_id: int, body: str) -> ChatMessageOut:
    other = db.get(User, recipient_id)
    if other is None:
        raise AppError(404, "not_found", "Person not found.")
    reason = reply_block(db, sender, other)
    if reason:
        raise AppError(403, "chat_not_allowed", reason)
    conv = find_conversation(db, sender.id, other.id)
    if conv is None:
        a, b = _pair(sender.id, other.id)
        conv = ChatConversation(user_a_id=a, user_b_id=b, started_by=sender.id)
        db.add(conv)
        db.flush()
    msg = ChatMessage(conversation_id=conv.id, sender_id=sender.id, body=body)
    db.add(msg)
    conv.last_message_at = utcnow()
    db.flush()
    _set_read(conv, sender.id, msg.id)  # your own message is read by you
    return _msg_out(msg, sender.id)


def _msg_out(m: ChatMessage, me: int) -> ChatMessageOut:
    return ChatMessageOut(id=m.id, conversation_id=m.conversation_id, sender_id=m.sender_id, body=m.body, created_at=m.created_at, mine=m.sender_id == me)


def _set_read(conv: ChatConversation, me: int, upto: int) -> None:
    if conv.user_a_id == me:
        conv.a_last_read_id = max(conv.a_last_read_id, upto)
    else:
        conv.b_last_read_id = max(conv.b_last_read_id, upto)


def _last_read(conv: ChatConversation, me: int) -> int:
    return conv.a_last_read_id if conv.user_a_id == me else conv.b_last_read_id


def get_mine(db: Session, user: User, conversation_id: int) -> ChatConversation:
    conv = db.get(ChatConversation, conversation_id)
    if conv is None or user.id not in (conv.user_a_id, conv.user_b_id):
        raise AppError(404, "not_found", "Conversation not found.")
    return conv


def other_of(db: Session, conv: ChatConversation, me: int) -> User:
    u = db.get(User, conv.user_b_id if conv.user_a_id == me else conv.user_a_id)
    assert u is not None
    return u


def conversations(db: Session, user: User) -> list[ChatConversationOut]:
    convs = db.scalars(
        select(ChatConversation).where(or_(ChatConversation.user_a_id == user.id, ChatConversation.user_b_id == user.id))
        .order_by(ChatConversation.last_message_at.desc().nulls_last(), ChatConversation.id.desc())
    ).all()
    out = []
    for c in convs:
        other = other_of(db, c, user.id)
        last = db.scalar(select(ChatMessage).where(ChatMessage.conversation_id == c.id).order_by(ChatMessage.id.desc()).limit(1))
        unread = db.scalar(select(func.count()).select_from(ChatMessage).where(ChatMessage.conversation_id == c.id, ChatMessage.id > _last_read(c, user.id), ChatMessage.sender_id != user.id)) or 0
        reason = reply_block(db, user, other)
        out.append(ChatConversationOut(
            id=c.id, other=ChatPerson(user_id=other.id, full_name=other.full_name, role=other.role.value),
            last_message=last.body[:120] if last else None, last_message_at=c.last_message_at, unread=unread,
            can_reply=reason is None, reply_blocked_reason=reason,
        ))
    return out


def messages(db: Session, user: User, conv: ChatConversation, after_id: int = 0, limit: int = 100) -> list[ChatMessageOut]:
    q = select(ChatMessage).where(ChatMessage.conversation_id == conv.id, ChatMessage.id > after_id)
    if after_id:
        rows = db.scalars(q.order_by(ChatMessage.id).limit(limit)).all()
    else:  # first load: the latest `limit` messages, oldest first
        rows = list(reversed(db.scalars(q.order_by(ChatMessage.id.desc()).limit(limit)).all()))
    return [_msg_out(m, user.id) for m in rows]


def mark_read(db: Session, user: User, conv: ChatConversation) -> None:
    top = db.scalar(select(func.max(ChatMessage.id)).where(ChatMessage.conversation_id == conv.id)) or 0
    _set_read(conv, user.id, top)


def unread_total(db: Session, user_id: int) -> int:
    rows = db.execute(
        select(func.count()).select_from(ChatMessage).join(ChatConversation, ChatConversation.id == ChatMessage.conversation_id)
        .where(or_(ChatConversation.user_a_id == user_id, ChatConversation.user_b_id == user_id), ChatMessage.sender_id != user_id,
               ChatMessage.id > case((ChatConversation.user_a_id == user_id, ChatConversation.a_last_read_id), else_=ChatConversation.b_last_read_id))
    ).scalar()
    return rows or 0


def contacts(db: Session, user: User, search: str | None) -> list[ChatPerson]:
    """People this user may start a conversation with."""
    like = f"%{search.strip()}%" if search and search.strip() else None
    is_admin = user.role == Role.ADMIN
    q = select(User).where(User.id != user.id)
    if not is_admin:  # admins see every account; everyone else only active ones
        q = q.where(User.status == AccountStatus.ACTIVE)
    if user.role == Role.APPLICANT:
        q = q.where(User.role == Role.ADMIN)
    elif not is_admin and not like:
        q = q.where(User.role.in_(STAFF))
    if like:
        q = q.where(or_(User.full_name.ilike(like), User.email.ilike(like)))
    people = []
    for u in db.scalars(q.order_by(User.full_name, User.id).limit(200 if is_admin else 40)).all():
        if u.role == Role.APPLICANT and reply_block(db, user, u):
            continue
        people.append(ChatPerson(user_id=u.id, full_name=u.full_name, role=u.role.value, active=u.status == AccountStatus.ACTIVE))
    return people
