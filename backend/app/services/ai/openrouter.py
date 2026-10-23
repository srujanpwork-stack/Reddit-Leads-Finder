import logging
from typing import List, Dict, Any, Tuple, Optional
import httpx
from app.services.ai.base import AIProvider

logger = logging.getLogger(__name__)

# Fallback curated list of recommended models on OpenRouter
POPULAR_MODELS = [
    {
        "id": "meta-llama/llama-3.3-70b-instruct",
        "name": "Meta Llama 3.3 70B Instruct (Fast & Inexpensive)",
        "context_length": 131072,
        "pricing": {"prompt": "0.00000035", "completion": "0.0000004"}
    },
    {
        "id": "anthropic/claude-3.5-haiku",
        "name": "Anthropic Claude 3.5 Haiku (High Quality Outreach)",
        "context_length": 200000,
        "pricing": {"prompt": "0.000001", "completion": "0.000005"}
    },
    {
        "id": "google/gemini-2.0-flash-001",
        "name": "Google Gemini 2.0 Flash (Fast & Capable)",
        "context_length": 1000000,
        "pricing": {"prompt": "0.0000001", "completion": "0.0000004"}
    },
    {
        "id": "openai/gpt-4o-mini",
        "name": "OpenAI GPT-4o Mini (Reliable JSON & Classification)",
        "context_length": 128000,
        "pricing": {"prompt": "0.00000015", "completion": "0.0000006"}
    }
]


class OpenRouterProvider(AIProvider):
    """OpenRouter API adapter for multi-model inference."""

    BASE_URL = "https://openrouter.ai/api/v1"

    def __init__(self, api_key: str):
        self.api_key = (api_key or "").strip()

    async def validate_credentials(self) -> bool:
        if not self.api_key:
            return False
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                res = await client.get(
                    f"{self.BASE_URL}/auth/key",
                    headers={"Authorization": f"Bearer {self.api_key}"}
                )
                return res.status_code == 200
        except Exception as e:
            logger.warning(f"OpenRouter credentials validation error: {e}")
            return False

    async def list_models(self) -> List[Dict[str, Any]]:
        if not self.api_key:
            return POPULAR_MODELS
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                res = await client.get(
                    f"{self.BASE_URL}/models",
                    headers={"Authorization": f"Bearer {self.api_key}"}
                )
                if res.status_code == 200:
                    data = res.json().get("data", [])
                    # Return top 30 relevant models formatted
                    formatted = []
                    for m in data[:30]:
                        formatted.append({
                            "id": m.get("id"),
                            "name": m.get("name", m.get("id")),
                            "context_length": m.get("context_length", 128000),
                            "pricing": m.get("pricing", {})
                        })
                    return formatted or POPULAR_MODELS
        except Exception as e:
            logger.warning(f"Failed to fetch live OpenRouter models: {e}")
        return POPULAR_MODELS

    async def generate_text(
        self,
        prompt: str,
        system_prompt: str,
        model: Optional[str] = None,
        max_tokens: int = 1000,
        temperature: float = 0.3
    ) -> Tuple[str, int, int, float]:
        if not self.api_key:
            raise ValueError("OpenRouter API key is missing or unconfigured.")

        chosen_model = model or "meta-llama/llama-3.3-70b-instruct"
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "HTTP-Referer": "https://github.com/freelance-leads-finder",
            "X-Title": "Reddit Freelance Lead Finder",
            "Content-Type": "application/json"
        }
        payload = {
            "model": chosen_model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": prompt}
            ],
            "max_tokens": max_tokens,
            "temperature": temperature
        }

        async with httpx.AsyncClient(timeout=45.0) as client:
            res = await client.post(
                f"{self.BASE_URL}/chat/completions",
                headers=headers,
                json=payload
            )
            if res.status_code != 200:
                raise RuntimeError(f"OpenRouter API error ({res.status_code}): {res.text[:300]}")

            data = res.json()
            choice = data["choices"][0]
            content = choice["message"]["content"]
            
            usage = data.get("usage", {})
            prompt_tokens = usage.get("prompt_tokens", 0)
            completion_tokens = usage.get("completion_tokens", 0)
            
            # Estimate cost based on rough standard rates ($0.50/M in, $1.50/M out avg)
            cost = (prompt_tokens * 0.0000005) + (completion_tokens * 0.0000015)
            
            return content, prompt_tokens, completion_tokens, round(cost, 6)

    async def health_check(self) -> Dict[str, Any]:
        if not self.api_key:
            return {"status": "unconfigured", "message": "No OpenRouter API key provided"}
        valid = await self.validate_credentials()
        return {
            "status": "healthy" if valid else "invalid_key",
            "message": "Connected to OpenRouter" if valid else "Invalid OpenRouter API Key"
        }
