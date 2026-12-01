import uuid

def new_installation_id() -> str:
    return str(uuid.uuid4())
