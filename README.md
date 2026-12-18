# API7 MCP Server

## Supported Operations

### Common Operations

- `get_resource`: Get resource details by ID or list resources based on filters
- `send_request_to_gateway`: Send a request or multiple requests to the API7ee gateway instance

### Permission Management

- `get_permission_policy`: Get permission policy details by ID or list permission policies
- `create_permission_policy`: Create a permission policy
- `update_permission_policy`: Update a permission policy
- `attach_permission_policy_to_role`: Attach a permission policy to a role
- `detach_permission_policy_from_role`: Detach a permission policy from a role
- `get_permission_policy_by_role`: Get permission policies attached to a role

### Role Management

- `get_role`: Get role details by ID or list roles
- `create_role`: Create a role
- `delete_role`: Delete a role
- `update_assigned_roles_for_user`: Update assigned roles for a user

### User Management

- `get_role_by_user_id`: Get role details by user ID
- `get_userId_by_username`: Get user ID by username

### Monitoring

- `get_prometheus_metrics`: Get Prometheus metrics from API7 Gateway, including status code distribution, request failures, total requests, bandwidth usage, latency, connections, and QPS

### Risk Management

- `check_risk`: Scan API7 resources configurations for security, performance, and compliance risks, then generates a structured report with actionable fixes

## Configuration in AI Client

### Prerequisites

You need a running API7 Enterprise instance and a Dashboard token. Install Node.js and `pnpm` on the machine that runs your AI client.

> **Security notice**
> If you use the npm package `api7-mcp@0.0.1`, switch to the source build below. That package skips TLS certificate verification and sends the Dashboard token with gateway test requests.

### Build from source

Clone the repository, install the dependencies, and build the server.

```bash
git clone https://github.com/api7/api7-mcp.git
cd api7-mcp
pnpm install
pnpm build
```

### Configure your AI client

Replace the example path with the absolute path to the built `dist/index.js` file.

```json
{
  "mcpServers": {
    "api7-mcp": {
      "command": "node",
      "args": ["/absolute/path/to/api7-mcp/dist/index.js"],
      "env": {
        "DASHBOARD_URL": "https://dashboard.example.com",
        "GATEWAY_URL": "https://gateway.example.com",
        "TOKEN": "your-api7ee-token"
      }
    }
  }
}
```

Use the final HTTPS URL for `DASHBOARD_URL`. The MCP server sends `TOKEN` as `X-API-KEY` only to the Dashboard and does not follow Dashboard redirects. The `send_request_to_gateway` tool requires `GATEWAY_URL`, uses Node.js default TLS verification for HTTPS, and accepts custom request headers, including a separate gateway API key.

### Dashboard TLS

By default, Node.js verifies the Dashboard certificate chain and hostname. Leave both TLS options unset for a certificate trusted by Node.js. After changing the `env` settings, restart the MCP server.

**Private CA or self-signed certificate**

Add the following entry to the MCP server's `env` object. Use an absolute path on the machine running the MCP server (typically the AI client machine).

```json
{ "DASHBOARD_CA_FILE": "/absolute/path/to/dashboard-ca.pem" }
```

The PEM file should contain the issuing CA certificate or the self-signed Dashboard certificate. Use only public certificates. This file replaces the default trust roots for Dashboard requests. The certificate must still match the hostname or IP address in `DASHBOARD_URL`.

**Temporary local testing only**

A Dashboard without a configured certificate may generate a new self-signed certificate at startup. Trusting that certificate alone cannot fix a hostname mismatch. For production, configure a stable certificate whose subject alternative names include the Dashboard hostname or IP address.

For a temporary test in an isolated environment, remove `DASHBOARD_CA_FILE` and add this entry to `env`:

```json
{ "DASHBOARD_TLS_SKIP_VERIFY": "true" }
```

Only the exact lowercase string `"true"` disables Dashboard certificate and hostname verification. This can expose your Dashboard token to an attacker impersonating the server. Remove the setting after testing. Setting it to `"true"` together with `DASHBOARD_CA_FILE` prevents startup. Neither setting affects gateway requests.

## Conversation Examples

### Common Operations

- "Show me the details of the service with ID 'svc123'."
- "List all routes in the 'prod' gateway group."
- "Send a GET request to '/status' on the gateway."

### Permission Management

- "Adjust xiaolin's permissions to only view the default gateway group."
- "Modify xiaolin's permissions to prevent viewing and editing consumer credential resources in any gateway group."
- "Update xiaolin's permissions to only view gateway groups with labels team: R&D and region: shenzhen."
- "What permissions does xiaolin currently have?"
- "Create a new permission policy named 'ReadOnlyConsumers' that only allows viewing consumers."
- "Attach the 'ReadOnlyConsumers' policy to the 'Auditor' role."
- "Remove the 'AdminAccess' policy from the 'Intern' role."

### Role Management

- "List all available roles."
- "Create a new role called 'DevOps'."
- "Delete the 'TemporaryAccess' role."
- "Assign the 'DevOps' and 'Monitoring' roles to the user 'johndoe'."

### User Management

- "What roles does the user with ID 'user456' have?"
- "Find the user ID for the username 'alice'."

### Monitoring

- "Show me the current QPS for the gateway."
- "Get the latency metrics for the past hour."

### Risk Management

- "Check my API configurations for any security risks."
- "Generate a risk report for the 'staging' environment."
