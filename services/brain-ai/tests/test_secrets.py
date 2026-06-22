from __future__ import annotations

import os
import sys
import types
from unittest.mock import MagicMock

from src.secrets import load_secrets_into_env


def test_no_op_outside_lambda(monkeypatch) -> None:  # type: ignore[no-untyped-def]
    monkeypatch.delenv("AWS_LAMBDA_FUNCTION_NAME", raising=False)
    # boto3 must never be imported on the no-op path.
    monkeypatch.setitem(sys.modules, "boto3", None)
    load_secrets_into_env()  # should return without touching SSM / boto3


def test_in_lambda_populates_env_with_decryption(monkeypatch) -> None:  # type: ignore[no-untyped-def]
    monkeypatch.setenv("AWS_LAMBDA_FUNCTION_NAME", "brain-ai")
    monkeypatch.delenv("VOYAGE_API_KEY", raising=False)
    monkeypatch.delenv("DATABASE_URL", raising=False)

    paginator = MagicMock()
    paginator.paginate.return_value = [
        {
            "Parameters": [
                {"Name": "/company-brain/prod/VOYAGE_API_KEY", "Value": "vk"},
                {"Name": "/company-brain/prod/DATABASE_URL", "Value": "postgres://x"},
            ]
        }
    ]
    client = MagicMock()
    client.get_paginator.return_value = paginator
    fake_boto3 = types.ModuleType("boto3")
    fake_boto3.client = MagicMock(return_value=client)  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "boto3", fake_boto3)

    load_secrets_into_env()

    paginator.paginate.assert_called_once_with(
        Path="/company-brain/prod/", WithDecryption=True
    )
    assert os.environ["VOYAGE_API_KEY"] == "vk"
    assert os.environ["DATABASE_URL"] == "postgres://x"
