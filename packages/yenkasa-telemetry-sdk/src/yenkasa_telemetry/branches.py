from .client import TelemetryClient
from .models import BranchIdentity

def register_branch(client: TelemetryClient, branch: BranchIdentity) -> str:
    return client.register_branch(branch)
