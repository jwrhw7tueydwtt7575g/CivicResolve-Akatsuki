from email import policy
from email.parser import BytesParser
from unittest.mock import MagicMock

import pytest

from services.api.app import notification
from services.api.app.case_email import build_message, tracking_url

REF = "CR-0123456789ABCDEF"


def test_email_tracking_link_and_inline_qr(monkeypatch):
    monkeypatch.setenv("VITE_PUBLIC_SITE_URL", "http://127.0.0.1:4173/app/")
    message = build_message(
        "demo@example.invalid",
        "test@example.invalid",
        "Case update",
        f"CivicResolve: {REF} submitted. <test>",
        ref=REF,
    )
    parsed = BytesParser(policy=policy.default).parsebytes(message.as_bytes())
    html = parsed.get_body(preferencelist=("html",)).get_content()
    plain = parsed.get_body(preferencelist=("plain",)).get_content()
    assert f"http://127.0.0.1:4173/app/?ref={REF}&lang=en" in plain
    assert f'href="http://127.0.0.1:4173/app/?ref={REF}&amp;lang=en"' in html
    assert "&lt;test&gt;" in html and "Local demo" in html
    image = next(p for p in parsed.walk() if p.get_content_type() == "image/png")
    assert image.get_content_disposition() == "inline"
    assert "cid:" + image["Content-ID"][1:-1] in html
    assert image.get_payload(decode=True).startswith(b"\x89PNG")


@pytest.mark.parametrize(
    "origin",
    [
        "javascript:bad",
        "https://user:password@example.org",
        "http://example.org",
        "https://example.org/?key=bad",
    ],
)
def test_invalid_origin_omits_link(monkeypatch, origin):
    monkeypatch.setenv("VITE_PUBLIC_SITE_URL", origin)
    assert tracking_url(REF) is None


async def test_private_and_verification_email_stay_plain(monkeypatch):
    mailbox = MagicMock()
    monkeypatch.setenv("SMTP_HOST", "test.invalid")
    monkeypatch.setenv("SMTP_FROM", "test@example.invalid")
    monkeypatch.setenv("SMTP_SSL", "0")
    monkeypatch.setattr(notification.smtplib, "SMTP", mailbox)
    for text, ref in [
        (notification.PROTECTED, REF),
        ("Verification code: 000000", None),
    ]:
        await notification.send_email(
            "demo@example.invalid", "CivicResolve", text, ref=ref
        )
        msg = mailbox.return_value.__enter__.return_value.send_message.call_args.args[0]
        assert not msg.is_multipart() and msg.get_content().strip() == text
        assert REF not in str(msg)
