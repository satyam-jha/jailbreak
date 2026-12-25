"""Where spending limits go before the web launch. For now every request is allowed.

Needed before anyone else can reach this server:
- requests per IP address
- requests per session (a full run makes at most 20)
- a daily spending cap

To refuse a request, raise HTTPException(429). The game then uses canned lines.
"""

from fastapi import Request


async def check_limits(request: Request) -> None:
    return
