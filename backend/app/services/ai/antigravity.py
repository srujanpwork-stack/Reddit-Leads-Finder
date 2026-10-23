from typing import List, Dict, Any, Tuple, Optional
from app.services.ai.base import AIProvider


class AntigravityOAuthProvider(AIProvider):
    """
    Antigravity OAuth Adapter.
    
    Status: Verified Unavailable.
    Rationale: Following investigation of Google Antigravity documentation and the Python SDK,
    Antigravity does not currently expose a public third-party OAuth endpoint allowing external
    web applications to authenticate and proxy arbitrary external Gemini completions on a user's behalf.
    Per specification section 7.2, this adapter explicitly reports as unavailable and does NOT
    attempt undocumented scraping, session hijacking, or silent substitution.
    """

    UNAVAILABLE_REASON = (
        "Antigravity OAuth is currently unavailable. Google Antigravity provides local IDE agent orchestration "
        "and CLI workflows, but does not currently expose an authorized public third-party OAuth identity provider "
        "for external web services to consume arbitrary Gemini API tokens. Please use the OpenRouter provider "
        "configured with your preferred Gemini or Claude model."
    )

    def __init__(self, token: Optional[str] = None):
        self.token = token

    async def validate_credentials(self) -> bool:
        return False

    async def list_models(self) -> List[Dict[str, Any]]:
        return []

    async def generate_text(
        self,
        prompt: str,
        system_prompt: str,
        model: Optional[str] = None,
        max_tokens: int = 1000,
        temperature: float = 0.3
    ) -> Tuple[str, int, int, float]:
        raise NotImplementedError(self.UNAVAILABLE_REASON)

    async def health_check(self) -> Dict[str, Any]:
        return {
            "status": "unavailable",
            "is_supported": False,
            "provider": "antigravity",
            "message": self.UNAVAILABLE_REASON
        }
