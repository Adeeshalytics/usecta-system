from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator


class Turn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=4000)

    @field_validator("content")
    @classmethod
    def _not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Type a question first")
        return v


class AskRequest(BaseModel):
    """The conversation so far, oldest first, ending with the new question."""
    messages: list[Turn] = Field(min_length=1, max_length=20)

    @model_validator(mode="after")
    def _ends_with_a_question(self):
        if self.messages[0].role != "user" or self.messages[-1].role != "user":
            raise ValueError("The conversation must start and end with a question")
        return self


class SpeakRequest(BaseModel):
    text: str = Field(max_length=2000)

    @field_validator("text")
    @classmethod
    def _not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Nothing to say")
        return v


class TableRow(BaseModel):
    cells: list[str]
    link: str


class Table(BaseModel):
    title: str
    columns: list[str]
    rows: list[TableRow]


class AskResponse(BaseModel):
    answer: str  # from the portal's records
    general: str  # general knowledge, shown under its own label
    tables: list[Table]


class AssistantStatus(BaseModel):
    configured: bool
