import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { sendMock } = vi.hoisted(() => ({ sendMock: vi.fn() }));
vi.mock("@aws-sdk/client-ssm", () => ({
  SSMClient: class {
    send = sendMock;
  },
  GetParametersByPathCommand: class {
    input: unknown;
    constructor(input: unknown) {
      this.input = input;
    }
  },
}));

import { loadSecretsIntoEnv } from "./secrets.js";

describe("loadSecretsIntoEnv", () => {
  const saved = { ...process.env };

  beforeEach(() => {
    sendMock.mockReset();
  });
  afterEach(() => {
    process.env = { ...saved };
  });

  it("is a no-op outside Lambda (AWS_LAMBDA_FUNCTION_NAME unset)", async () => {
    delete process.env["AWS_LAMBDA_FUNCTION_NAME"];
    await loadSecretsIntoEnv();
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("in Lambda: fetches with decryption and populates process.env (prefix stripped)", async () => {
    process.env["AWS_LAMBDA_FUNCTION_NAME"] = "ingest-webhook";
    delete process.env["VOYAGE_API_KEY"];
    delete process.env["DATABASE_URL"];
    sendMock.mockResolvedValueOnce({
      Parameters: [
        { Name: "/company-brain/prod/VOYAGE_API_KEY", Value: "vk" },
        { Name: "/company-brain/prod/DATABASE_URL", Value: "postgres://x" },
      ],
    });

    await loadSecretsIntoEnv();

    expect(sendMock).toHaveBeenCalledTimes(1);
    const cmd = sendMock.mock.calls[0]?.[0] as { input: { WithDecryption: boolean; Path: string } };
    expect(cmd.input.WithDecryption).toBe(true);
    expect(cmd.input.Path).toBe("/company-brain/prod/");
    expect(process.env["VOYAGE_API_KEY"]).toBe("vk");
    expect(process.env["DATABASE_URL"]).toBe("postgres://x");
  });

  it("paginates via NextToken", async () => {
    process.env["AWS_LAMBDA_FUNCTION_NAME"] = "ingest-webhook";
    sendMock
      .mockResolvedValueOnce({
        Parameters: [{ Name: "/company-brain/prod/A", Value: "1" }],
        NextToken: "t2",
      })
      .mockResolvedValueOnce({
        Parameters: [{ Name: "/company-brain/prod/B", Value: "2" }],
      });

    await loadSecretsIntoEnv();

    expect(sendMock).toHaveBeenCalledTimes(2);
    expect(process.env["A"]).toBe("1");
    expect(process.env["B"]).toBe("2");
  });
});
