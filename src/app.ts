import express from 'express'
import cors from 'cors'
import { errorMiddleware } from './middlewares/error.middleware.js'
import { csrfProtection } from './middlewares/csrf.middleware.js'
import { env } from './config/env.js'
import { AppError } from './utils/app.error.js'
import cookieParser from 'cookie-parser'
import authRoutes from './modules/auth/auth.routes.js'
import userRoutes from './modules/users/users.routes.js'
import unitRoutes from './modules/units/units.routes.js'
import categoriesRoutes from "./modules/categories/categories.routes.js";
import productsRoutes from "./modules/products/products.routes.js";
import suppliersRoutes from './modules/suppliers/suppliers.routes.js';
import inventoryRoutes from "./modules/inventory/inventory.routes.js";
import purchasesRoutes from "./modules/purchases/purchases.routes.js"
import salesRoutes from "./modules/sales/sales.routes.js"
import customersRoutes from "./modules/customers/customers.routes.js";
import returnsRoutes from "./modules/returns/returns.routes.js";
import reportRouter from './modules/reports/reports.routes.js'
import dashboardRouter from "./modules/dashboard/dashboard.routes.js";


const app = express()

app.use(
  cors({
    origin: env.FRONTEND_ORIGIN,
    credentials: true,
    methods: ["GET", "POST", "PATCH", "OPTIONS"],
    allowedHeaders: ["Content-Type", "X-Selo-Request"],
  }),
);

app.use(express.json())
app.use(cookieParser())

const basePath = env.API_BASE_PATH
  ? env.API_BASE_PATH.startsWith("/")
    ? env.API_BASE_PATH
    : `/${env.API_BASE_PATH}`
  : "";
const apiPrefixes = basePath ? ["/api", `${basePath}/api`] : ["/api"];
const healthPaths = basePath
  ? ["/health", `${basePath}/health`, "/api/health", `${basePath}/api/health`]
  : ["/health", "/api/health"];

app.use(apiPrefixes, csrfProtection);

app.use(apiPrefixes.map((p) => `${p}/auth`), authRoutes);
app.use(apiPrefixes.map((p) => `${p}/users`), userRoutes);
app.use(apiPrefixes.map((p) => `${p}/units`), unitRoutes);
app.use(apiPrefixes.map((p) => `${p}/categories`), categoriesRoutes);
app.use(apiPrefixes.map((p) => `${p}/products`), productsRoutes);
app.use(apiPrefixes.map((p) => `${p}/suppliers`), suppliersRoutes);
app.use(apiPrefixes.map((p) => `${p}/inventory`), inventoryRoutes);
app.use(apiPrefixes.map((p) => `${p}/purchases`), purchasesRoutes);
app.use(apiPrefixes.map((p) => `${p}/sales`), salesRoutes);
app.use(apiPrefixes.map((p) => `${p}/customers`), customersRoutes);
app.use(apiPrefixes.map((p) => `${p}/returns`), returnsRoutes);
app.use(apiPrefixes.map((p) => `${p}/reports`), reportRouter);
app.use(apiPrefixes.map((p) => `${p}/dashboard`), dashboardRouter);

app.get(healthPaths, (_req, res) => {
    res.status(200).json({
        success: true,
        message: "Server is healthy",
        data: null
    })
})

app.use((_req, _res, next)=>{
    next(new AppError("Route not found", 404, "NOT_FOUND"))
})

// Error middleware must be registered last.
app.use(errorMiddleware)

export default app
