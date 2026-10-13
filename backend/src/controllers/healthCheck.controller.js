const Responder = require('../utils/responder');

const getHealthStatus = async (req, res) => {
  try {
    return Responder.success(res, {
      status: 'UP',
      timestamp: new Date().toISOString(),
      uptime: process.uptime()
    });
  } catch (error) {
    return Responder.error(res, 'Database connection failed', 500);
  }
};

module.exports = {
  getHealthStatus
};
