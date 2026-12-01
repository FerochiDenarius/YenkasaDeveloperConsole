from __future__ import annotations
from dataclasses import dataclass, asdict
from datetime import datetime, timezone
from typing import Any, Optional


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


@dataclass(frozen=True)
class CompanyIdentity:
    source_company_id: str
    company_name: str
    country: Optional[str] = None
    industry: Optional[str] = None
    contact_email: Optional[str] = None
    central_company_id: Optional[str] = None


@dataclass(frozen=True)
class BranchIdentity:
    source_branch_id: str
    branch_code: str
    branch_name: str
    location: Optional[str] = None
    central_company_id: Optional[str] = None
    central_branch_id: Optional[str] = None


@dataclass(frozen=True)
class InstallationIdentity:
    installation_id: str
    platform: str
    platform_version: Optional[str] = None
    company_id: Optional[str] = None
    branch_id: Optional[str] = None
    hostname: Optional[str] = None
    operating_system: Optional[str] = None
    operating_system_version: Optional[str] = None
    architecture: Optional[str] = None
    activation_status: Optional[str] = None


@dataclass(frozen=True)
class FeedbackEvent:
    title: str
    description: str
    category: str = "GENERAL_FEEDBACK"
    severity: str = "LOW"
    company_id: Optional[str] = None
    branch_id: Optional[str] = None
    reporting_user_id: Optional[str] = None
    reporting_user_name: Optional[str] = None
    reporting_user_role: Optional[str] = None
    installation_id: Optional[str] = None
    application_module: Optional[str] = None
    application_version: Optional[str] = None
    device_metadata: Optional[dict[str, Any]] = None
    error_code: Optional[str] = None
    source_event_id: Optional[str] = None
    report_type: Optional[str] = None
    industry_id: Optional[str] = None
    organization_name: Optional[str] = None
    branch_name: Optional[str] = None
    operating_system: Optional[str] = None
    diagnostic_information: Optional[dict[str, Any]] = None


@dataclass(frozen=True)
class FeedbackMessage:
    report_id: str
    message: str
    author_id: Optional[str] = None
    author_name: Optional[str] = None
    source_event_id: Optional[str] = None


@dataclass(frozen=True)
class FeedbackAttachment:
    report_id: str
    file_name: str
    content_type: str
    data: bytes


@dataclass(frozen=True)
class ErrorEvent:
    title: str
    message: str
    severity: str = "MEDIUM"
    component: Optional[str] = None
    company_id: Optional[str] = None
    branch_id: Optional[str] = None


def model_dict(value: Any) -> dict[str, Any]:
    return asdict(value) if hasattr(value, "__dataclass_fields__") else dict(value)
