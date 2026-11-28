function OutputPanel({ output }) {
  const hasTests = output && Array.isArray(output.tests) && output.tests.length > 0;

  return (
    <div className="h-full bg-base-100 flex flex-col">
      <div className="px-4 py-2 bg-base-200 border-b border-base-300 font-semibold text-sm">
        Output
      </div>
      <div className="flex-1 overflow-auto p-4">
        {output === null ? (
          <p className="text-base-content/50 text-sm">
            Click "Run Code" to run your solution against the test cases...
          </p>
        ) : hasTests ? (
          <div className="space-y-3">
            <p
              className={`text-sm font-semibold ${output.success ? "text-success" : "text-error"}`}
            >
              {output.success ? "All tests passed" : "Some tests failed"} ({output.passed}/
              {output.total} passed)
            </p>

            <div className="space-y-2">
              {output.tests.map((test) => (
                <div
                  key={test.index}
                  className="rounded border border-base-300 p-2 text-sm font-mono"
                >
                  <div className={test.passed ? "text-success" : "text-error"}>
                    {test.passed ? "✓" : "✗"}{" "}
                    {test.hidden ? `Hidden test ${test.index + 1}` : `Test ${test.index + 1}`}
                  </div>

                  {!test.hidden && !test.passed && (
                    <div className="mt-1 text-xs text-base-content/80 whitespace-pre-wrap break-all">
                      <div>Input: {test.input}</div>
                      <div>Expected: {test.expected}</div>
                      {test.error ? (
                        <div className="text-error">Error: {test.error}</div>
                      ) : (
                        <div>Actual: {test.actual}</div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {output.output && (
              <div>
                <p className="text-xs text-base-content/60 mb-1">Your program output</p>
                <pre className="text-sm font-mono text-base-content whitespace-pre-wrap">
                  {output.output}
                </pre>
              </div>
            )}
          </div>
        ) : (
          <div>
            {output.output && (
              <pre className="text-sm font-mono text-base-content whitespace-pre-wrap mb-2">
                {output.output}
              </pre>
            )}
            <pre className="text-sm font-mono text-error whitespace-pre-wrap">{output.error}</pre>
          </div>
        )}
      </div>
    </div>
  );
}
export default OutputPanel;
