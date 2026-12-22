/** Pipeline slice. Owned by the pipeline region. */
export type PipelineEvent = { type: "pipeline/select"; assignmentId: string | undefined };

export interface PipelineState {
  selectedAssignment: string | undefined;
}

export const initialPipeline: PipelineState = { selectedAssignment: undefined };

export function reducePipeline(s: PipelineState, e: { type: string }): PipelineState {
  const ev = e as PipelineEvent;
  return ev.type === "pipeline/select" ? { selectedAssignment: ev.assignmentId } : s;
}
