// Metrics are computed live from whatever scenarios have been evaluated so far.
export function computeMetrics(scenarios) {
  const n = scenarios.length;
  if (n === 0) {
    return { count: 0, avgTriageTime: 0, routingAccuracy: 0, highUrgency: 0, urgencyAccuracy: 0, correctRoutes: 0 };
  }
  const totalTime = scenarios.reduce((sum, x) => sum + x.predicted.triageTimeSec, 0);
  const correctRoutes = scenarios.filter((x) => x.predicted.route === x.expected.route).length;
  const correctUrgency = scenarios.filter((x) => x.predicted.urgency === x.expected.urgency).length;
  const highUrgency = scenarios.filter((x) => x.predicted.urgency === 'high').length;
  return {
    count: n,
    avgTriageTime: totalTime / n,
    routingAccuracy: (correctRoutes / n) * 100,
    urgencyAccuracy: (correctUrgency / n) * 100,
    highUrgency,
    correctRoutes,
  };
}

export function routeBreakdown(scenarios) {
  const map = new Map();
  for (const x of scenarios) map.set(x.predicted.route, (map.get(x.predicted.route) || 0) + 1);
  return [...map.entries()].sort((a, b) => b[1] - a[1]);
}
