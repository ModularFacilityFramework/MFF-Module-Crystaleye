// Middleware for the routes only the mx module's backend may call, through
// coreApi.callModule (it lists crystaleye in its "requires"). Core signs such a
// call, so a user calling the route directly is refused. mx's own routes decide
// which of its users may do what.
module.exports = coreApi => [coreApi.authenticateToken, (req, res, next) => {
  if (req.delegatedFrom === 'mx') return next();
  return res.status(403).json({ error: 'Only the MX module may call this' });
}];
