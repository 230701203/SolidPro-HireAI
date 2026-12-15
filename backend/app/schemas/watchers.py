from pydantic import BaseModel, Field


class StaffOption(BaseModel):
    user_id: int
    full_name: str
    email: str
    role: str


class WatcherItem(BaseModel):
    user_id: int
    notify: bool = True


class WatchersIn(BaseModel):
    watchers: list[WatcherItem] = Field(default_factory=list, max_length=200)


class WatchersOut(BaseModel):
    watchers: list[WatcherItem]
    staff: list[StaffOption]
