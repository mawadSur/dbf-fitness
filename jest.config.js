module.exports = {
  preset: 'jest-expo',
  // Half the cores, not all of them: on a busy laptop (Docker + the local Supabase stack + Chrome)
  // one worker per core starved the render-heavy suites and tripped the 5s timeout at random.
  // Capping concurrency fixes that without raising any timeout that would hide a real hang.
  maxWorkers: '50%',
};
