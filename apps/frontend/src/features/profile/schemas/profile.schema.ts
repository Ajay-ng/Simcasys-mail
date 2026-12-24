import { z } from "zod";

export const personalInfoSchema = z.object({
  full_name: z.string().trim().min(2, "Full name must be at least 2 characters"),
  display_name: z.string().trim().min(2, "Display name must be at least 2 characters"),
  phone_number: z.string().trim().max(32, "Contact number is too long"),
  location: z.string().trim().max(120, "Location is too long"),
});

export type PersonalInfoFormValues = z.infer<typeof personalInfoSchema>;

export const changePasswordSchema = z
  .object({
    current_password: z.string().min(1, "Current password is required"),
    new_password: z.string().min(10, "New password must be at least 10 characters"),
    confirm_password: z.string().min(1, "Confirm your new password"),
  })
  .refine((data) => data.new_password === data.confirm_password, {
    message: "Passwords do not match",
    path: ["confirm_password"],
  });

export type ChangePasswordFormValues = z.infer<typeof changePasswordSchema>;

export const signatureSchema = z.object({
  name: z.string().trim().min(1, "Signature name is required"),
  content_html: z.string().trim().min(1, "Signature content is required"),
  is_default: z.boolean(),
});

export type SignatureFormValues = z.infer<typeof signatureSchema>;
