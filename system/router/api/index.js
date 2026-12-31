const express = require('express');
const healthRouter = require('./health.router');
const authRouter = require('./auth.router');
const pageRouter = require('./page.router');
const postRouter = require('./post.router');
const widgetRouter = require('./widget.router');
const cmsRouter = require('./cms.router');
const uploadRouter = require('./upload.router');
const fileRouter = require('./file.router');
const themeRouter = require('./theme.router');

const router = express.Router();

router.use('/health', healthRouter);
router.use('/auth', authRouter);
router.use('/pages', pageRouter);
router.use('/posts', postRouter);
router.use('/widgets', widgetRouter);
router.use('/themes', themeRouter);
router.use('/cms', cmsRouter);
router.use('/uploads', uploadRouter);
router.use('/files', fileRouter);

module.exports = router;

