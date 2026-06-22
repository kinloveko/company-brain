import {
  SSMClient,
  GetParametersByPathCommand,
} from "@aws-sdk/client-ssm";

const SSM_PATH = "/company-brain/prod/";

// Populate process.env from SSM SecureString parameters at Lambda cold start.
//
// True no-op outside Lambda: when AWS_LAMBDA_FUNCTION_NAME is unset (local dev,
// tests) it returns immediately and never touches SSM — config keeps coming
// from .env / the real process env, so local behaviour is unchanged.
//
// Ordering: this runs BEFORE the env-dependent code is imported, so the env
// validator (src/env.ts) sees the fetched secrets and still fail-fasts on
// anything missing. It changes WHEN env validates, not WHETHER.
export async function loadSecretsIntoEnv(): Promise<void> {
  if (!process.env["AWS_LAMBDA_FUNCTION_NAME"]) return;

  const client = new SSMClient({});
  let nextToken: string | undefined;
  do {
    const out = await client.send(
      new GetParametersByPathCommand({
        Path: SSM_PATH,
        WithDecryption: true,
        Recursive: false,
        NextToken: nextToken,
      }),
    );
    for (const p of out.Parameters ?? []) {
      if (p.Name === undefined || p.Value === undefined) continue;
      const key = p.Name.slice(SSM_PATH.length); // strip prefix → env var name
      process.env[key] = p.Value;
    }
    nextToken = out.NextToken;
  } while (nextToken !== undefined);
}
