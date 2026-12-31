"""Render a masked case update with a locally generated tracking QR."""

import io
import os
import re
from email.message import EmailMessage
from email.utils import make_msgid
from html import escape
from urllib.parse import urlsplit

import qrcode

LOCAL_SITE = "http://127.0.0.1:4173"


def tracking_url(ref):
    if not ref or not re.fullmatch(r"CR-[A-F0-9]{16}", ref):
        return None
    try:
        site = urlsplit(os.getenv("VITE_PUBLIC_SITE_URL") or LOCAL_SITE)
        if (
            not site.hostname
            or site.username is not None
            or site.password is not None
            or site.query
            or site.fragment
            or site.path.rstrip("/") not in ("", "/app")
            or not re.fullmatch(r"[A-Za-z0-9.-]+(:[0-9]+)?", site.netloc)
            or site.port == 0
            or not (
                site.scheme == "https"
                or (
                    site.scheme == "http"
                    and site.hostname in ("localhost", "127.0.0.1")
                )
            )
        ):
            return None
    except ValueError:
        return None
    return f"{site.scheme}://{site.netloc}/app/?ref={ref}&lang=en"


def build_message(sender, recipient, subject, text, *, ref=None):
    msg = EmailMessage()
    msg["From"] = sender
    msg["To"] = recipient
    link = tracking_url(ref)
    if not link:
        msg["Subject"] = subject
        msg.set_content(text)
        return msg

    msg["Subject"] = f"{subject} · {ref}"
    local = urlsplit(link).hostname in ("localhost", "127.0.0.1")
    hint = (
        "Local demo. Open the link on the computer running CivicResolve."
        if local
        else "Scan the QR code or use the button to check the latest status."
    )
    msg.set_content(f"{text}\n\nTrack your case\n{link}\n\n{hint}\n")
    qr = qrcode.QRCode(box_size=6, border=4)
    qr.add_data(link)
    qr.make(fit=True)
    png = io.BytesIO()
    qr.make_image().save(png, format="PNG")
    cid = make_msgid(domain="civicresolve.local")
    url = escape(link, quote=True)
    update = text.removeprefix(f"CivicResolve: {ref} ").removeprefix(
        f"CivicResolve update for {ref}. "
    )
    update = update[:1].upper() + update[1:]
    msg.add_alternative(
        f"""<!doctype html>
<html lang="en"><body style="margin:0;background:#eef4f3;font-family:Arial,sans-serif;color:#183434">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;background:white;border:1px solid #d4e3e0;border-radius:16px">
<tr><td style="background:#064d49;color:white;padding:22px 28px;border-radius:16px 16px 0 0;font-size:21px;font-weight:bold">CivicResolve</td></tr>
<tr><td style="padding:26px 28px 0">
<div style="font-size:12px;font-weight:bold;color:#08766b;letter-spacing:1.8px">CASE UPDATE</div>
<h1 style="font-size:22px;margin:8px 0 14px;overflow-wrap:anywhere">{ref}</h1>
<p style="font-size:16px;line-height:1.55;margin:0 0 20px">{escape(update)}</p>
<a href="{url}" style="display:inline-block;padding:14px 24px;border-radius:8px;background:#00665c;color:white;text-decoration:none;font-weight:bold">Track your case</a>
</td></tr>
<tr><td align="center" style="padding:20px 28px">
<img src="cid:{cid[1:-1]}" width="156" height="156" alt="Case tracking QR code">
<p style="font-size:14px;line-height:1.5;color:#465e5c;margin:6px 0">{hint}</p>
</td></tr>
<tr><td style="border-top:1px solid #dee9e7;padding:18px 28px 24px;font-size:13px;line-height:1.5">
If the button doesn’t work, copy this link into your browser.<br>
<a style="color:#00665c;word-break:break-all" href="{url}">{url}</a>
</td></tr></table></td></tr></table></body></html>""",
        subtype="html",
    )
    msg.get_payload()[-1].add_related(
        png.getvalue(),
        maintype="image",
        subtype="png",
        cid=cid,
        disposition="inline",
        filename="track-case.png",
    )
    return msg
