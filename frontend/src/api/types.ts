// Відповіді API (див. backend/app/schemas.py).

export type Me = {
  role: "teacher" | "student";
  id: number;
  name: string;
  /** Для вчителя — пошта, для учня — логін. */
  login: string;
};

export type ClassroomSummary = {
  id: number;
  name: string;
  student_count: number;
};

export type StudentRow = {
  id: number;
  display_name: string;
  username: string;
  /** Пароль учня (бачить лише вчитель); null — якщо учня створено до збереження паролів. */
  password: string | null;
  stars: number;
  completed: string[];
  updated_at: string | null;
};

export type ClassroomDetail = {
  id: number;
  name: string;
  students: StudentRow[];
};
