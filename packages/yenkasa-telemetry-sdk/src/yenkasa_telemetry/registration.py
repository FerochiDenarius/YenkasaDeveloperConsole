from .client import TelemetryClient
from .models import CompanyIdentity

def register_company(client: TelemetryClient, company: CompanyIdentity) -> str:
    return client.register_company(company)
