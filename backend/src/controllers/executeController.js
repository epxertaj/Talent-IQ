import { PROBLEM_TESTS } from "../lib/problems.js";
import {
  ExecutionServiceError,
  MAX_CODE_LENGTH,
  runProblemTests,
  SUPPORTED_LANGUAGES,
} from "../lib/execution.js";

export async function testCode(req, res) {
  try {
    const { problem, language, code } = req.body ?? {};

    if (typeof problem !== "string" || typeof language !== "string" || typeof code !== "string") {
      return res.status(400).json({ message: "problem, language and code are required" });
    }

    if (!Object.hasOwn(PROBLEM_TESTS, problem)) {
      return res.status(400).json({ message: "Unknown problem" });
    }

    if (!SUPPORTED_LANGUAGES.includes(language)) {
      return res.status(400).json({ message: `Unsupported language: ${language}` });
    }

    if (!code.trim()) {
      return res.status(400).json({ message: "Code is empty" });
    }

    if (code.length > MAX_CODE_LENGTH) {
      return res.status(413).json({ message: `Code is too long (max ${MAX_CODE_LENGTH} characters)` });
    }

    const result = await runProblemTests({ problemId: problem, language, code });
    res.status(200).json(result);
  } catch (error) {
    console.log("Error in testCode controller:", error.message);

    if (error instanceof ExecutionServiceError) {
      return res.status(502).json({ message: error.message });
    }
    res.status(500).json({ message: "Internal Server Error" });
  }
}
