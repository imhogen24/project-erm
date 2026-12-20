// D12.2, Operator Competency Log: the Field Engineer tests each operator
// trained on D11.3 on practical tasks, and the operator and the client's
// manager sign on the Field Engineer's screen.
export const COMPETENCY_LOG = "D12.2"

export const PASS = "Pass"

export const NEEDS_RETRAINING = "Needs Retraining"

export const taskStatuses = [PASS, NEEDS_RETRAINING]

// The four tasks the sheet starts 2.0 on, each with the sheet's example
// observation, which the Field Engineer may reword or add to.
export const competencyTasks = [
  {
    task: "1. Perform safe startup sequence.",
    example: "Correctly engaged main breaker and cleared faults.",
  },
  {
    task: "2. Successfully load and run one cycle.",
    example: "Hesitated on clamping mechanism; corrected after reminder.",
  },
  {
    task: "3. Demonstrate Emergency Stop (E-Stop).",
    example: "Successfully located and engaged E-Stop.",
  },
  {
    task: "4. Identify 3 primary grease/lube points.",
    example: "Pointed out all main bearings.",
  },
]

export const acknowledgment =
  "By signing below, the Operator acknowledges they have received the D10.2 User Manual, and understand the safe operating limits of this equipment, completed the practical training"
