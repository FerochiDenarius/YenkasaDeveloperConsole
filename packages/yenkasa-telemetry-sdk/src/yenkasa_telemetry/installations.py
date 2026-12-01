from .client import TelemetryClient
from .models import InstallationIdentity

def register_installation(client: TelemetryClient, installation: InstallationIdentity) -> str:
    return client.register_installation(installation)
