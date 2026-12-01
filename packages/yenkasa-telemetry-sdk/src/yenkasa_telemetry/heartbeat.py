from .client import TelemetryClient
from .models import InstallationIdentity

def send_heartbeat(client: TelemetryClient, installation: InstallationIdentity, health: str = "OK") -> str:
    return client.send_heartbeat(installation, health)
