from .client import TelemetryClient
from .models import ErrorEvent

def report_error(client: TelemetryClient, event: ErrorEvent) -> str:
    return client.report_error(event)
