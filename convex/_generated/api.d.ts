/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as collectionSharing from "../collectionSharing.js";
import type * as collections from "../collections.js";
import type * as cutover from "../cutover.js";
import type * as http from "../http.js";
import type * as identityLifecycle from "../identityLifecycle.js";
import type * as model_collectionAccess from "../model/collectionAccess.js";
import type * as model_privateCollection from "../model/privateCollection.js";
import type * as model_taskRevision from "../model/taskRevision.js";
import type * as privateTasks from "../privateTasks.js";

import type { ApiFromModules, FilterApi, FunctionReference } from "convex/server";

declare const fullApi: ApiFromModules<{
  collectionSharing: typeof collectionSharing;
  collections: typeof collections;
  cutover: typeof cutover;
  http: typeof http;
  identityLifecycle: typeof identityLifecycle;
  "model/collectionAccess": typeof model_collectionAccess;
  "model/privateCollection": typeof model_privateCollection;
  "model/taskRevision": typeof model_taskRevision;
  privateTasks: typeof privateTasks;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<typeof fullApi, FunctionReference<any, "public">>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<typeof fullApi, FunctionReference<any, "internal">>;

export declare const components: {};
