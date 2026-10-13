class Responder {
  static success(res, data, status = 200) {
    return res.status(status).json(data);
  }

  static created(res, data) {
    return res.status(201).json(data);
  }

  static error(res, message, status = 500) {
    return res.status(status).json({ message });
  }

  static badRequest(res, message, errors = undefined) {
    return res.status(400).json({ 
      message, 
      ...(errors ? { errors } : {}) 
    });
  }

  static unauthorized(res, message = 'Unauthorized access') {
    return res.status(401).json({ message });
  }

  static forbidden(res, message = 'Forbidden access') {
    return res.status(403).json({ message });
  }

  static notFound(res, message = 'Resource not found') {
    return res.status(404).json({ message });
  }
}

module.exports = Responder;
