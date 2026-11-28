// Server-side problem definitions: hidden test cases and the Java call builders.
// The expected value of every test is computed by a reference solution when the module loads,
// so test data never has to be hand-written. Titles/difficulties must match
// frontend/src/data/problems.js.

// ---------- deterministic pseudo-random numbers (mulberry32) ----------
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- reference solutions ----------
const refTwoSum = (nums, target) => {
  const seen = new Map();
  for (let i = 0; i < nums.length; i++) {
    const j = seen.get(target - nums[i]);
    if (j !== undefined) return [j, i];
    seen.set(nums[i], i);
  }
  return null;
};

const refReverseString = (s) => [...s].reverse();

const refIsPalindrome = (s) => {
  const t = s.toLowerCase().replace(/[^a-z0-9]/g, "");
  return t === [...t].reverse().join("");
};

const refMaxSubArray = (nums) => {
  let best = nums[0];
  let cur = nums[0];
  for (let i = 1; i < nums.length; i++) {
    cur = Math.max(nums[i], cur + nums[i]);
    best = Math.max(best, cur);
  }
  return best;
};

const refMaxArea = (height) => {
  let l = 0;
  let r = height.length - 1;
  let best = 0;
  while (l < r) {
    best = Math.max(best, Math.min(height[l], height[r]) * (r - l));
    if (height[l] < height[r]) l++;
    else r--;
  }
  return best;
};

// ---------- generated inputs ----------
function bigTwoSum() {
  for (let seed = 7; ; seed++) {
    const r = rng(seed);
    const used = new Set();
    const nums = [];
    while (nums.length < 2000) {
      const v = Math.floor(r() * 1e9) - 5e8; // keep every pair sum inside +-1e9
      if (!used.has(v)) {
        used.add(v);
        nums.push(v);
      }
    }
    const target = nums[1500] + nums[1999];
    let pairs = 0;
    const counts = new Map();
    for (const v of nums) {
      pairs += counts.get(target - v) || 0;
      counts.set(v, (counts.get(v) || 0) + 1);
    }
    if (pairs === 1) return [nums, target]; // exactly one valid answer
  }
}

function bigInts(seed, n, lo, hi) {
  const r = rng(seed);
  return Array.from({ length: n }, () => lo + Math.floor(r() * (hi - lo + 1)));
}

function bigChars(seed, n) {
  const r = rng(seed);
  // printable ASCII without quote / backslash so the Java literals stay trivial
  const pool = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 !#$%&()*+,-./:;<=>?@[]^_{|}~";
  return Array.from({ length: n }, () => pool[Math.floor(r() * pool.length)]);
}

const q = (value) => JSON.stringify(value); // valid Java / Python string literal for printable ASCII

// ---------- problems ----------
// cases: { input: [...args], hidden?: boolean }  (the first non-hidden cases are shown to the user)
const DEFINITIONS = {
  "two-sum": {
    title: "Two Sum",
    difficulty: "easy",
    fn: "twoSum",
    mutates: false,
    compare: "unordered", // "return the answer in any order"
    ref: refTwoSum,
    java: ([nums, target]) => `return j(Solution.twoSum(ints(${q(JSON.stringify(nums))}), ${target}));`,
    cases: [
      { input: [[2, 7, 11, 15], 9] },
      { input: [[3, 2, 4], 6] },
      { input: [[3, 3], 6] },
      { input: [[-1, -2, -3, -4, -5], -8], hidden: true },
      { input: [[0, 4, 3, 0], 0], hidden: true },
      { input: [[1000000000, -999999999, 7], 1], hidden: true },
      { input: [[5, 75, 25, 9, 1], 100], hidden: true },
      { input: bigTwoSum(), hidden: true },
    ],
  },

  "reverse-string": {
    title: "Reverse String",
    difficulty: "easy",
    fn: "reverseString",
    mutates: true, // must reverse the given array in place
    compare: "exact",
    ref: refReverseString,
    java: ([s]) => `char[] a = chars(${q(JSON.stringify(s))}); Solution.reverseString(a); return j(a);`,
    cases: [
      { input: [["h", "e", "l", "l", "o"]] },
      { input: [["H", "a", "n", "n", "a", "h"]] },
      { input: [["a"]], hidden: true },
      { input: [["a", "b"]], hidden: true },
      { input: [["r", "a", "c", "e", "c", "a", "r"]], hidden: true },
      { input: [[" ", "!", "a", "#"]], hidden: true },
      { input: [bigChars(11, 1001)], hidden: true },
    ],
  },

  "valid-palindrome": {
    title: "Valid Palindrome",
    difficulty: "easy",
    fn: "isPalindrome",
    mutates: false,
    compare: "exact",
    ref: refIsPalindrome,
    java: ([s]) => `return j(Solution.isPalindrome(${q(s)}));`,
    cases: [
      { input: ["A man, a plan, a canal: Panama"] },
      { input: ["race a car"] },
      { input: [" "] },
      { input: [""], hidden: true },
      { input: ["0P"], hidden: true },
      { input: ["ab_a"], hidden: true },
      { input: [".,"], hidden: true },
      { input: ["No lemon, no melon"], hidden: true },
      { input: ["ab"], hidden: true },
      { input: ["a".repeat(10000) + "b" + "a".repeat(10000)], hidden: true },
      { input: ["a".repeat(10000) + "bc" + "a".repeat(10000)], hidden: true },
    ],
  },

  "maximum-subarray": {
    title: "Maximum Subarray",
    difficulty: "medium",
    fn: "maxSubArray",
    mutates: false,
    compare: "exact",
    ref: refMaxSubArray,
    java: ([nums]) => `return j(Solution.maxSubArray(ints(${q(JSON.stringify(nums))})));`,
    cases: [
      { input: [[-2, 1, -3, 4, -1, 2, 1, -5, 4]] },
      { input: [[1]] },
      { input: [[5, 4, -1, 7, 8]] },
      { input: [[-1]], hidden: true },
      { input: [[-2, -1]], hidden: true },
      { input: [[-3, -2, -1, -5]], hidden: true },
      { input: [[0, 0, 0]], hidden: true },
      { input: [[1, -1, 1, -1, 1]], hidden: true },
      { input: [bigInts(21, 2000, -1000, 1000)], hidden: true },
    ],
  },

  "container-with-most-water": {
    title: "Container With Most Water",
    difficulty: "medium",
    fn: "maxArea",
    mutates: false,
    compare: "exact",
    ref: refMaxArea,
    java: ([height]) => `return j(Solution.maxArea(ints(${q(JSON.stringify(height))})));`,
    cases: [
      { input: [[1, 8, 6, 2, 5, 4, 8, 3, 7]] },
      { input: [[1, 1]] },
      { input: [[4, 3, 2, 1, 4]], hidden: true },
      { input: [[1, 2, 1]], hidden: true },
      { input: [[2, 3, 4, 5, 18, 17, 6]], hidden: true },
      { input: [[0, 0, 0]], hidden: true },
      { input: [bigInts(31, 2000, 0, 10000)], hidden: true },
    ],
  },
};

// attach the expected value of every test, computed by the reference solution
export const PROBLEM_TESTS = Object.fromEntries(
  Object.entries(DEFINITIONS).map(([id, def]) => [
    id,
    {
      ...def,
      cases: def.cases.map((c) => {
        const args = JSON.parse(JSON.stringify(c.input));
        const result = def.ref(...args);
        return { input: c.input, hidden: !!c.hidden, expected: result };
      }),
    },
  ])
);

// title -> difficulty, used to validate session creation
export const PROBLEM_DIFFICULTY = new Map(
  Object.values(DEFINITIONS).map((def) => [def.title, def.difficulty])
);
