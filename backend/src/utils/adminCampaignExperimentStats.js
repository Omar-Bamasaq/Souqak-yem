function logGamma(value) {
  const coefficients = [
    676.5203681218851,
    -1259.1392167224028,
    771.3234287776531,
    -176.6150291621406,
    12.507343278686905,
    -0.13857109526572012,
    9.9843695780195716e-6,
    1.5056327351493116e-7
  ];
  if (value < 0.5) {
    return Math.log(Math.PI) - Math.log(Math.sin(Math.PI * value)) - logGamma(1 - value);
  }
  const adjusted = value - 1;
  let sum = 0.99999999999980993;
  for (let index = 0; index < coefficients.length; index += 1) {
    sum += coefficients[index] / (adjusted + index + 1);
  }
  const t = adjusted + coefficients.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (adjusted + 0.5) * Math.log(t) - t + Math.log(sum);
}

function logCombination(total, selected) {
  if (selected < 0 || selected > total) return Number.NEGATIVE_INFINITY;
  return logGamma(total + 1) - logGamma(selected + 1) - logGamma(total - selected + 1);
}

export function fisherExactTwoSided({
  successesA,
  failuresA,
  successesB,
  failuresB
}) {
  const values = [successesA, failuresA, successesB, failuresB];
  if (values.some((value) => !Number.isSafeInteger(value) || value < 0)) {
    throw new TypeError("Fisher exact test requires non-negative integer counts");
  }
  const sampleA = successesA + failuresA;
  const sampleB = successesB + failuresB;
  const totalSuccesses = successesA + successesB;
  const total = sampleA + sampleB;
  if (total === 0) return 1;

  const minimum = Math.max(0, totalSuccesses - sampleB);
  const maximum = Math.min(sampleA, totalSuccesses);
  const observedLogProbability = logCombination(sampleA, successesA)
    + logCombination(sampleB, totalSuccesses - successesA)
    - logCombination(total, totalSuccesses);
  let probability = 0;
  for (let successes = minimum; successes <= maximum; successes += 1) {
    const logProbability = logCombination(sampleA, successes)
      + logCombination(sampleB, totalSuccesses - successes)
      - logCombination(total, totalSuccesses);
    if (logProbability <= observedLogProbability + 1e-12) {
      probability += Math.exp(logProbability);
    }
  }
  return Math.min(1, probability);
}

export function calculateExperimentMetric({
  metric,
  views,
  successes
}) {
  if (!["unique_ctr", "unique_conversion_rate"].includes(metric)) {
    throw new TypeError("Unsupported experiment metric");
  }
  if (!Number.isSafeInteger(views) || views < 0
    || !Number.isSafeInteger(successes) || successes < 0
    || successes > views) {
    throw new TypeError("Experiment metric counts are invalid");
  }
  return views === 0 ? null : successes / views;
}
