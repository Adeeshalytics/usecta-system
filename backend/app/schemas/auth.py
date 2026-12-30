from uuid import UUID

from pydantic import BaseModel, EmailStr, Field


class Token(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class RefreshRequest(BaseModel):
    refresh_token: str


class ChangePassword(BaseModel):
    current_password: str = Field(min_length=1, max_length=200)
    new_password: str = Field(min_length=12, max_length=200)


class UserBase(BaseModel):
    name: str
    email: EmailStr
    role: str = "analyst"


class UserCreate(UserBase):
    password: str = Field(min_length=6)


class UserOut(UserBase):
    id: UUID
    notification_prefs: dict = {}
    is_active: bool = True
    supplier_id: UUID | None = None

    model_config = {"from_attributes": True}
