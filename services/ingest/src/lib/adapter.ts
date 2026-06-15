export interface GraphNode {
  source: string;
  externalId: string;
  type: string;
  label: string;
  properties: Record<string, unknown>;
}

export interface GraphEdge {
  fromExternalId: string;
  toExternalId: string;
  type: string;
}

export interface GraphPayload {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface ParseSuccess<T> {
  success: true;
  data: T;
}

export interface ParseFailure {
  success: false;
  errors: Record<string, string[]>;
}

export type ParseResult<T> = ParseSuccess<T> | ParseFailure;

export interface SourceAdapter<TParsed> {
  readonly source: string;
  verify(
    rawBody: Buffer,
    headers: Readonly<Record<string, string | string[] | undefined>>,
    query?: Readonly<Record<string, string | string[] | undefined>>,
  ): boolean;
  parse(payload: unknown): ParseResult<TParsed>;
  toGraph(parsed: TParsed): GraphPayload;
}
