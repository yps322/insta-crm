import re
from datetime import date
from typing import Literal, Optional
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator

Product = Literal["life", "term", "health", "motor", "investment", "other"]
Stage = Literal["new", "contacted", "meeting", "proposal", "documents", "won", "lost"]
Frequency = Literal["monthly", "quarterly", "half_yearly", "yearly", "single"]


def normalise_phone(value: str) -> str:
    """Returns +<country><number>. A bare 10 digit mobile is treated as Indian."""
    raw = value.strip()
    digits = re.sub(r"\D", "", raw)
    if not raw.startswith("+"):
        if len(digits) == 11 and digits.startswith("0"):
            digits = digits[1:]
        if len(digits) == 10 and digits[0] in "6789":
            digits = "91" + digits
        elif not (len(digits) == 12 and digits.startswith("91")):
            raise ValueError("Enter a 10 digit mobile number, or +countrycode for NRI clients")
    if not 8 <= len(digits) <= 15 or (digits.startswith("91") and len(digits) != 12):
        raise ValueError("Invalid phone number")
    return "+" + digits


class Model(BaseModel):
    @model_validator(mode="before")
    @classmethod
    def blank_to_none(cls, data):
        if isinstance(data, dict):
            return {k: (None if isinstance(v, str) and not v.strip() else v) for k, v in data.items()}
        return data


class Person(Model):
    name: str = Field(max_length=120)
    phone: str
    email: Optional[str] = None
    city: Optional[str] = None
    notes: Optional[str] = None
    whatsapp_opt_in: bool = False

    @field_validator("phone")
    @classmethod
    def phone_ok(cls, v):
        return normalise_phone(v)


class Lead(Person):
    product: Product = "life"
    source: Optional[str] = None
    stage: Stage = "new"
    expected_premium: Optional[float] = Field(None, ge=0)
    next_followup: Optional[date] = None


class Client(Person):
    date_of_birth: Optional[date] = None


class Activity(Model):
    kind: Literal["note", "call", "meeting", "whatsapp"] = "note"
    body: str = Field(max_length=2000)
    next_followup: Optional[date] = None


class Policy(Model):
    client_id: UUID
    insurer: str
    plan_name: str
    policy_number: str
    product: Product = "life"
    sum_assured: Optional[float] = Field(None, ge=0)
    premium_amount: float = Field(gt=0)
    frequency: Frequency
    first_due_date: date
    premium_end_date: Optional[date] = None
    grace_days: Optional[int] = Field(None, ge=0, le=90)

    @model_validator(mode="after")
    def dates_ok(self):
        if self.premium_end_date and self.premium_end_date < self.first_due_date:
            raise ValueError("Last premium date cannot be before the next due date")
        return self


class PolicyEdit(Model):
    premium_amount: Optional[float] = Field(None, gt=0)
    first_due_date: Optional[date] = None
    status: Optional[Literal["active", "lapsed", "matured", "surrendered", "cancelled"]] = None


class Payment(Model):
    paid_on: date
    payment_mode: Optional[str] = None
    receipt_ref: Optional[str] = None


class Template(Model):
    title: str
    body: str = Field(max_length=4000)
    meta_template_name: Optional[str] = None
    meta_language: Optional[str] = "en"
    meta_params: Optional[str] = None


class Profile(Model):
    full_name: str
    phone: Optional[str] = None


class MessageTarget(Model):
    lead_id: Optional[UUID] = None
    client_id: Optional[UUID] = None
    premium_id: Optional[UUID] = None
    template_id: Optional[UUID] = None

    @model_validator(mode="after")
    def someone(self):
        if not (self.lead_id or self.client_id or self.premium_id):
            raise ValueError("Choose a lead, client or premium")
        return self


class Send(MessageTarget):
    channel: Literal["link", "cloud_api"] = "link"
    body: str = Field("", max_length=4000)
