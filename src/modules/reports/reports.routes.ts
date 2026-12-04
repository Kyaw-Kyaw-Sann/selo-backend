import { Router } from "express";
import * as reportControllers from './reports.controller.js'
import { requireOwner } from "../../middlewares/role.middleware.js";
import { requireAuth } from "../../middlewares/auth.middleware.js";

const reportRouter = Router()

reportRouter.use(requireAuth, requireOwner);

reportRouter.get('/sales', reportControllers.getSalesReport )
reportRouter.get("/products", reportControllers.getProductReport);
reportRouter.get("/payments", reportControllers.getPaymentReport);
reportRouter.get("/inventory", reportControllers.getInventoryReport);
reportRouter.get("/cashiers", reportControllers.getCashierReport);

export default reportRouter
