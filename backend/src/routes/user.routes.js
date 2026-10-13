const router = require('express').Router();
const userController = require('../controllers/user.controller');
const { adminMiddleware } = require('../middleware/auth.middleware');

// All user management routes require admin privileges
router.use(adminMiddleware);

router.get('/', userController.getUsers);
router.post('/', userController.createUser);
router.put('/:id', userController.updateUser);
router.delete('/:id', userController.deleteUser);

module.exports = router;
