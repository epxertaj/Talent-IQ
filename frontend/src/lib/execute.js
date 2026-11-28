import axiosInstance from "./axios";

/**
 * Runs the user's code against the problem's test cases on the server
 * (the server executes it in a Piston sandbox and keeps the hidden tests private).
 *
 * @param {string} problemId - id from data/problems.js (e.g. "two-sum")
 * @param {string} language - "javascript" | "python" | "java"
 * @param {string} code - the user's solution
 * @returns {Promise<{status:"passed"|"failed"|"error", success:boolean, passed?:number, total?:number,
 *   tests?:Array, output?:string, error?:string}>}
 */
export async function runTests(problemId, language, code) {
  try {
    const { data } = await axiosInstance.post("/execute/test", {
      problem: problemId,
      language,
      code,
    });
    return data;
  } catch (error) {
    return {
      status: "error",
      success: false,
      tests: [],
      error: error.response?.data?.message || `Failed to execute code: ${error.message}`,
    };
  }
}
