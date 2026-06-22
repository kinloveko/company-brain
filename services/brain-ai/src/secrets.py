from __future__ import annotations

import os

_SSM_PATH = "/company-brain/prod/"


def load_secrets_into_env() -> None:
    """Populate os.environ from SSM SecureString parameters at Lambda cold start.

    True no-op outside Lambda: when AWS_LAMBDA_FUNCTION_NAME is unset (local dev,
    tests) it returns immediately and never imports boto3 or touches SSM — config
    keeps coming from .env / the real process env.

    Must be called BEFORE Settings() is instantiated, so the pydantic validator
    sees the fetched secrets and still fail-fasts on anything missing. It changes
    WHEN env validates, not WHETHER.
    """
    if not os.environ.get("AWS_LAMBDA_FUNCTION_NAME"):
        return

    import boto3  # lazy: only needed inside Lambda

    ssm = boto3.client("ssm")
    paginator = ssm.get_paginator("get_parameters_by_path")
    for page in paginator.paginate(Path=_SSM_PATH, WithDecryption=True):
        for param in page.get("Parameters", []):
            name = param.get("Name")
            value = param.get("Value")
            if name and value is not None:
                os.environ[name[len(_SSM_PATH) :]] = value
