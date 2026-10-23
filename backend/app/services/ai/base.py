from abc import ABC, abstractmethod
from typing import List, Dict, Any, Tuple, Optional


class AIProvider(ABC):
    """Abstract interface for AI inference providers."""

    @abstractmethod
    async def validate_credentials(self) -> bool:
        """Validates that API credentials are functional."""
        pass

    @abstractmethod
    async def list_models(self) -> List[Dict[str, Any]]:
        """Returns available models supported by this provider."""
        pass

    @abstractmethod
    async def generate_text(
        self,
        prompt: str,
        system_prompt: str,
        model: Optional[str] = None,
        max_tokens: int = 1000,
        temperature: float = 0.3
    ) -> Tuple[str, int, int, float]:
        """
        Executes text generation.
        Returns: (generated_text, prompt_tokens, completion_tokens, estimated_cost_usd)
        """
        pass

    @abstractmethod
    async def health_check(self) -> Dict[str, Any]:
        """Checks provider connectivity and health status."""
        pass
