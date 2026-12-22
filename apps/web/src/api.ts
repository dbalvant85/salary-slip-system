export type Department = "PRIMARY" | "SECONDARY";
export type EmployeeStatus = "ACTIVE" | "RETIRED" | "RELEASED";
export interface Employee {
  id: string;
  sevarthId: string;
  departmentCode: Department;
  employeeOrder: number;
  fullNameMr: string;
  designationCode: string;
  employeeClass: "CLASS_3" | "CLASS_4";
  gender?: string | null;
  mobile?: string | null;
  dateOfBirth: string;
  appointmentDate: string;
  salaryEffectiveMonth: string;
  status: EmployeeStatus;
  rowVersion: number;
}
const base = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");
export class ApiError extends Error {
  constructor(message: string, public status: number, public details?: unknown) { super(message); }
}
export async function api<T>(path: string, token?: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(base + path, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...init.headers
    }
  });
  const data = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) throw new ApiError(String(data.error ?? "Request failed"), response.status, data.details);
  return data as T;
}
export const login = (pin: string) => api<{token:string;expiresAt:string}>("/api/auth/login", undefined, {
  method:"POST", body:JSON.stringify({pin})
});
export const listEmployees = (token:string, department:Department, status:EmployeeStatus|"ALL"="ACTIVE") =>
  api<{employees:Employee[];count:number}>(`/api/employees?department=${department}&status=${status}`,token);
