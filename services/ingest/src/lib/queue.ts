import {
  SQSClient,
  SendMessageCommand,
  ReceiveMessageCommand,
  DeleteMessageCommand,
} from "@aws-sdk/client-sqs";
import { env } from "../env.js";
import type { IngestMessage } from "./messages.js";

export interface Queue {
  enqueue(msg: IngestMessage): Promise<void>;
}

function sqsClient(): SQSClient {
  return new SQSClient({
    region: env.AWS_REGION,
    // LocalStack override for local dev; unset in deploy (real SQS).
    ...(env.SQS_ENDPOINT ? { endpoint: env.SQS_ENDPOINT } : {}),
  });
}

function requireQueueUrl(): string {
  if (!env.SQS_QUEUE_URL) {
    throw new Error("SQS_QUEUE_URL is not set");
  }
  return env.SQS_QUEUE_URL;
}

// Producer — used by the receiver (Fastify route locally, API GW Lambda in deploy).
export class SqsQueue implements Queue {
  constructor(
    private readonly client: SQSClient,
    private readonly queueUrl: string,
  ) {}

  static fromEnv(): SqsQueue {
    return new SqsQueue(sqsClient(), requireQueueUrl());
  }

  async enqueue(msg: IngestMessage): Promise<void> {
    await this.client.send(
      new SendMessageCommand({
        QueueUrl: this.queueUrl,
        MessageBody: JSON.stringify(msg),
      }),
    );
  }
}

// Test double — no AWS.
export class InMemoryQueue implements Queue {
  readonly messages: IngestMessage[] = [];
  async enqueue(msg: IngestMessage): Promise<void> {
    this.messages.push(msg);
  }
}

// Local-only consumer for the dev poller (LocalStack/real SQS). In deploy the
// worker Lambda receives messages from the SQS event source instead of polling.
export interface RawSqsMessage {
  body: string;
  receiptHandle: string;
}

export class SqsConsumer {
  constructor(
    private readonly client: SQSClient,
    private readonly queueUrl: string,
  ) {}

  static fromEnv(): SqsConsumer {
    return new SqsConsumer(sqsClient(), requireQueueUrl());
  }

  async receive(max = 5): Promise<RawSqsMessage[]> {
    const out = await this.client.send(
      new ReceiveMessageCommand({
        QueueUrl: this.queueUrl,
        MaxNumberOfMessages: max,
        WaitTimeSeconds: 5,
      }),
    );
    return (out.Messages ?? []).map((m) => ({
      body: m.Body ?? "",
      receiptHandle: m.ReceiptHandle ?? "",
    }));
  }

  async remove(receiptHandle: string): Promise<void> {
    await this.client.send(
      new DeleteMessageCommand({
        QueueUrl: this.queueUrl,
        ReceiptHandle: receiptHandle,
      }),
    );
  }
}
