"""Downloads a file named by an API caller without letting it reach private or internal addresses."""
import asyncio
import ipaddress
import socket
from urllib.parse import urljoin, urlsplit

import httpx

MAX_BYTES = 16 * 1024 * 1024
MAX_REDIRECTS = 3


async def public_ip(host: str, port: int) -> str:
    try:
        infos = await asyncio.get_running_loop().getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except OSError:
        raise ValueError("Alamat file tidak ditemukan")
    ips = [ipaddress.ip_address(i[4][0].split("%")[0]) for i in infos]
    if not ips or any(not ip.is_global or ip.is_multicast for ip in ips):
        raise ValueError("Alamat file tidak diizinkan (jaringan internal)")
    return str(ips[0])


async def fetch(url: str) -> bytes:
    for _ in range(MAX_REDIRECTS + 1):
        parts = urlsplit(url or "")
        if parts.scheme not in ("http", "https") or not parts.hostname or parts.username:
            raise ValueError("URL file tidak valid")
        port = parts.port or (443 if parts.scheme == "https" else 80)
        ip = await public_ip(parts.hostname, port)
        # connect to the address that was checked, so a second DNS answer cannot redirect us
        netloc = f"[{ip}]:{port}" if ":" in ip else f"{ip}:{port}"
        target = parts._replace(netloc=netloc, fragment="").geturl()
        async with httpx.AsyncClient(timeout=30, trust_env=False) as hc:
            async with hc.stream("GET", target, headers={"Host": parts.netloc},
                                 extensions={"sni_hostname": parts.hostname}) as r:
                if r.is_redirect:
                    url = urljoin(url, r.headers.get("location", ""))
                    continue
                if r.status_code != 200:
                    raise ValueError(f"File tidak bisa diunduh (HTTP {r.status_code})")
                data = bytearray()
                async for chunk in r.aiter_bytes():
                    data += chunk
                    if len(data) > MAX_BYTES:
                        raise ValueError("File lebih dari 16 MB")
        if not data:
            raise ValueError("File kosong")
        return bytes(data)
    raise ValueError("Terlalu banyak redirect")
