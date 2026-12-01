import { FirebaseError } from "firebase/app";
import { auth } from "./firebaseClient";

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | null | undefined;
    email: string | null | undefined;
    emailVerified: boolean | null | undefined;
    isAnonymous: boolean | null | undefined;
    tenantId: string | null | undefined;
    providerInfo: Array<{
      providerId: string | null | undefined;
      email: string | null | undefined;
    }>;
  };
}

export function isPermissionDeniedError(error: unknown): boolean {
  if (error instanceof FirebaseError) {
    return error.code === "permission-denied";
  }
  if (error instanceof Error) {
    return error.message.toLowerCase().includes("missing or insufficient permissions");
  }
  return false;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  const json = JSON.stringify(errInfo);
  console.error("Firestore Error: ", json);
  throw new Error(json);
}

export function friendlyFirestoreMessage(error: unknown): string {
  if (error instanceof FirebaseError) {
    if (error.code === "permission-denied") {
      return "Action not permitted. Check that you are signed in and own this game or player.";
    }
    if (error.code === "unavailable") {
      return "Network unavailable. Changes will sync once back online.";
    }
  }
  if (error instanceof Error) {
    return error.message || "Cloud sync operation failed.";
  }
  return "Cloud sync operation failed.";
}
