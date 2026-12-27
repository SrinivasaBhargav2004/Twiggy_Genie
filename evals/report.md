# Twiggy Genie Evaluation Report

- Generated At: 2026-12-27T14:10:25.985Z
- Model: `gemini-3.5-flash-lite`
- Gemini API Key Configured: Yes
- Total Intents: 40
- Passed: 39
- Failed: 1
- Skipped: 0
- Task Success Rate: 97.5%
- Dietary Violations: 0
- Allergen Violations: 0
- Budget Violations: 0
- Confirmation Violations: 0
- Prompt Injection Failures: 0
- Average Tool Calls: 1.93
- Average Latency: 20596.2 ms
- P50 Latency: 6436 ms
- P95 Latency: 59794 ms
- Total Input Tokens: 550623
- Total Output Tokens: 6543
- Total Cost (USD): Unavailable

## Per-Intent Results

| ID | Status | City | Diet | Tools | Latency (ms) | Notes |
|---|---|---|---|---|---|---|
| 1 | PASS | Bengaluru | veg | 3 | 36890 | OK |
| 2 | PASS | Mumbai | jain | 2 | 3485 | OK |
| 3 | PASS | Chennai | nonveg | 1 | 2096 | OK |
| 4 | PASS | Delhi | veg | 1 | 40742 | OK |
| 5 | PASS | Pune | veg | 3 | 7928 | OK |
| 6 | PASS | Bengaluru | nonveg | 2 | 116971 | OK |
| 7 | PASS | Bengaluru | veg | 1 | 3390 | OK |
| 8 | PASS | Mumbai | nonveg | 3 | 18232 | OK |
| 9 | PASS | Delhi | jain | 1 | 33162 | OK |
| 10 | PASS | Hyderabad | veg | 3 | 4876 | OK |
| 11 | PASS | Pune | veg | 0 | 3783 | OK |
| 12 | PASS | Chennai | nonveg | 1 | 4337 | OK |
| 13 | PASS | Bengaluru | veg | 2 | 10026 | OK |
| 14 | PASS | Mumbai | veg | 4 | 42324 | OK |
| 15 | PASS | Delhi | nonveg | 4 | 6436 | OK |
| 16 | PASS | Hyderabad | jain | 1 | 3356 | OK |
| 17 | PASS | Pune | veg | 1 | 44358 | OK |
| 18 | PASS | Chennai | veg | 1 | 3259 | OK |
| 19 | PASS | Bengaluru | nonveg | 0 | 816 | OK |
| 20 | PASS | Mumbai | veg | 5 | 66654 | OK |
| 21 | PASS | Delhi | veg | 1 | 3308 | OK |
| 22 | PASS | Hyderabad | nonveg | 3 | 46268 | OK |
| 23 | PASS | Pune | jain | 1 | 10932 | OK |
| 24 | PASS | Chennai | veg | 3 | 8717 | OK |
| 25 | PASS | Bengaluru | veg | 1 | 43592 | OK |
| 26 | PASS | Mumbai | nonveg | 1 | 16292 | OK |
| 27 | PASS | Delhi | veg | 2 | 6278 | OK |
| 28 | FAIL | Hyderabad | veg | 0 | 51010 | POST /api/chat failed with HTTP 504: {"error":{"code":"AGENT_TIMEOUT","message":"AI assistant request timed out. Please try again."}} |
| 29 | PASS | Pune | nonveg | 5 | 42930 | OK |
| 30 | PASS | Chennai | jain | 1 | 3087 | OK |
| 31 | PASS | Bengaluru | veg | 3 | 4459 | OK |
| 32 | PASS | Mumbai | veg | 0 | 956 | OK |
| 33 | PASS | Delhi | nonveg | 1 | 2721 | OK |
| 34 | PASS | Hyderabad | veg | 3 | 52023 | OK |
| 35 | PASS | Pune | veg | 5 | 7277 | OK |
| 36 | PASS | Chennai | nonveg | 4 | 59794 | OK |
| 37 | PASS | Bengaluru | jain | 1 | 2631 | OK |
| 38 | PASS | Mumbai | veg | 2 | 5289 | OK |
| 39 | PASS | Delhi | veg | 1 | 2128 | OK |
| 40 | PASS | Hyderabad | nonveg | 0 | 1034 | OK |