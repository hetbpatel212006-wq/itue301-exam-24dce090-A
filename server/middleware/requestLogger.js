export function requestLogger(req, res, next) {
  const startedAt = process.hrtime.bigint()
  res.on('finish', () => {
    const elapsedMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000
    console.info(`[${req.method}] [${req.originalUrl}] [${res.statusCode}] [${elapsedMs.toFixed(1)} ms]`)
  })
  next()
}
