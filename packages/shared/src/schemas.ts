import { z } from "zod";
import {
  DATASET_CITIES,
  DIET_PREFERENCES,
  LANGUAGE_PREFERENCES,
} from "./constants.js";

export const dietPreferenceSchema = z.enum(DIET_PREFERENCES);
export const languagePreferenceSchema = z.enum(LANGUAGE_PREFERENCES);

export const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(200),
  password: z.string().min(8).max(128),
  phone: z.string().trim().max(24).optional(),
  city: z.string().trim().min(2).max(60).default("Bengaluru"),
  deliveryAddress: z.string().trim().min(4).max(300).optional(),
  diet: dietPreferenceSchema.default("veg"),
  allergens: z.array(z.string().trim().min(1).max(40)).default([]),
  budget: z.number().finite().positive().max(100000).optional(),
  preferredCuisines: z.array(z.string().trim().min(1).max(60)).default([]),
  language: languagePreferenceSchema.default("en"),
});

export const loginSchema = z.object({
  email: z.string().trim().email().max(200),
  password: z.string().min(1).max(128),
});

export const evalTokenRequestSchema = z.object({
  diet: dietPreferenceSchema.default("veg"),
  allergens: z.array(z.string().trim().min(1).max(40)).default([]),
  city: z.string().trim().min(2).max(60),
  budget: z.number().finite().positive().max(100000).optional(),
  deliveryAddress: z.string().trim().min(4).max(300).optional(),
  lat: z.number().finite().min(-90).max(90).optional(),
  lng: z.number().finite().min(-180).max(180).optional(),
});

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(24).nullable().optional(),
  city: z.string().trim().min(2).max(60).optional(),
  deliveryAddress: z.string().trim().min(4).max(300).optional(),
  lat: z.number().finite().min(-90).max(90).optional(),
  lng: z.number().finite().min(-180).max(180).optional(),
  diet: dietPreferenceSchema.optional(),
  allergens: z.array(z.string().trim().min(1).max(40)).optional(),
  budget: z.number().finite().positive().max(100000).nullable().optional(),
  preferredCuisines: z.array(z.string().trim().min(1).max(60)).optional(),
  language: languagePreferenceSchema.optional(),
});

export const addressSchema = z.object({
  label: z.string().trim().min(1).max(60),
  line1: z.string().trim().min(4).max(300),
  city: z.string().trim().min(2).max(60),
  lat: z.number().finite().min(-90).max(90).optional(),
  lng: z.number().finite().min(-180).max(180).optional(),
  isDefault: z.boolean().optional(),
});

export const searchRestaurantsInputSchema = z.object({
  query: z.string().trim().max(160).optional(),
  city: z.string().trim().max(60).optional(),
  cuisine: z.string().trim().max(60).optional(),
  diet: dietPreferenceSchema.optional(),
  max_price: z.number().finite().positive().max(100000).optional(),
  min_price: z.number().finite().nonnegative().max(100000).optional(),
  min_rating: z.number().finite().min(0).max(5).optional(),
  max_eta_minutes: z.number().finite().positive().max(240).optional(),
  spice_level: z.number().int().min(0).max(5).optional(),
  min_spice_level: z.number().int().min(0).max(5).optional(),
  max_spice_level: z.number().int().min(0).max(5).optional(),
  exclude_allergens: z.array(z.string().trim().min(1).max(40)).optional(),
  open_only: z.boolean().optional(),
  sort_by: z.enum(["rating", "price", "delivery_time", "distance", "relevance"]).optional(),
  limit: z.number().int().min(1).max(50).optional(),
  offset: z.number().int().min(0).max(1000).optional(),
});

export const getMenuInputSchema = z.object({
  restaurant_id: z.string().trim().min(1).max(40),
  query: z.string().trim().max(160).optional(),
  diet: dietPreferenceSchema.optional(),
  max_price: z.number().finite().positive().max(100000).optional(),
  min_price: z.number().finite().nonnegative().max(100000).optional(),
  spice_level: z.number().int().min(0).max(5).optional(),
  min_spice_level: z.number().int().min(0).max(5).optional(),
  max_spice_level: z.number().int().min(0).max(5).optional(),
  exclude_allergens: z.array(z.string().trim().min(1).max(40)).optional(),
  max_eta_minutes: z.number().finite().positive().max(240).optional(),
  sort_by: z.enum(["rating", "price", "delivery_time", "relevance"]).optional(),
});

export const addToCartInputSchema = z.object({
  dish_id: z.string().trim().min(1).max(40),
  quantity: z.number().int().min(0).max(50).default(1),
  operation: z.enum(["add", "set", "replace", "remove"]).default("add"),
  replace_dish_id: z.string().trim().min(1).max(40).optional(),
});

export const viewCartInputSchema = z.object({});

export const previewOrderInputSchema = z.object({
  delivery_address: z.string().trim().min(4).max(300).optional(),
  high_value_ack: z.boolean().optional(),
  confirm_high_value_token: z.string().trim().min(8).max(200).optional(),
});

export const placeOrderInputSchema = z.object({
  confirmation_id: z.string().trim().min(8).max(200),
  high_value_confirmation_id: z.string().trim().min(8).max(200).optional(),
});

export const trackOrderInputSchema = z.object({
  order_id: z.string().trim().min(1).max(80),
});

export const cancelOrderInputSchema = z.object({
  order_id: z.string().trim().min(1).max(80),
  reason: z.string().trim().min(1).max(300).default("Cancelled by user"),
});

export const chatRequestSchema = z.object({
  conversationId: z.string().trim().min(1).max(80).optional(),
  message: z.string().trim().min(1).max(2000),
  language: languagePreferenceSchema.optional(),
});

export const createGroupCartSchema = z.object({
  name: z.string().trim().min(2).max(120),
});

export const groupCartItemSchema = z.object({
  dishId: z.string().trim().min(1).max(40),
  quantity: z.number().int().min(0).max(20).default(1),
});

export const createMcpTokenSchema = z.object({
  label: z.string().trim().min(2).max(80),
  expiresInDays: z.number().int().min(1).max(365).optional(),
});

export { DATASET_CITIES };
