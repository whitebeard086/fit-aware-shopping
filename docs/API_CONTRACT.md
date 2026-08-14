# V1 API Contract

The exact route names may evolve, but the boundaries below should remain.

## Authentication

The extension should authenticate to the backend without exposing provider secrets.

Possible initial approach:
- web app login
- extension receives/uses an authenticated session/token appropriate for the chosen auth design

Keep authentication implementation separate from fit logic.

## Body profile

```http
GET /v1/fit-profiles
POST /v1/fit-profiles
GET /v1/fit-profiles/:id
PATCH /v1/fit-profiles/:id
DELETE /v1/fit-profiles/:id
```

## Product fit evaluation

```http
POST /v1/fit/evaluate
```

Conceptual request:

```json
{
  "fitProfileId": "profile_123",
  "product": {
    "marketplace": "temu",
    "url": "https://...",
    "title": "..."
  },
  "sizes": [
    {
      "label": "XL",
      "measurements": [
        {
          "type": "length",
          "value": 78,
          "unit": "cm"
        }
      ]
    }
  ]
}
```

Response:

```json
{
  "recommendedSize": "XL",
  "score": 94,
  "confidence": "high",
  "measurements": [
    {
      "type": "length",
      "status": "match",
      "score": 100,
      "weight": 0.3
    }
  ],
  "warnings": [],
  "engineVersion": "1.0.0"
}
```

## Extraction

A synchronous endpoint can be used for the earliest MVP:

```http
POST /v1/extraction/normalize
```

Later, expensive work should become asynchronous:

```http
POST /v1/extraction/jobs
GET /v1/extraction/jobs/:id
```

## API principles

- Validate all request payloads.
- Use DTOs/schema validation.
- Return structured errors.
- Never expose raw LLM credentials.
- Keep marketplace-specific extraction details out of generic fit endpoints.
