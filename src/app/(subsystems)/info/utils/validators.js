// src/app/(subsystems)/info/utils/validators.js
export const validators = {
  email: (email) => {
    const pattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return pattern.test(email);
  },

  password: (password) => {
    if (password.length < 8) return false;
    if (!/[A-Z]/.test(password)) return false;
    if (!/[a-z]/.test(password)) return false;
    if (!/[0-9]/.test(password)) return false;
    if (!/[^A-Za-z0-9]/.test(password)) return false;
    return true;
  },

  mobileNumber: (number) => {
    const pattern = /^[0-9+\-\s()]{10,15}$/;
    return pattern.test(number);
  },

  fullName: (name) => {
    return name.trim().length >= 2;
  },

  passwordMatch: (password, confirmPassword) => {
    return password === confirmPassword;
  }
};

export const validateForm = (data, rules) => {
  const errors = {};

  for (const [field, value] of Object.entries(data)) {
    if (rules[field]) {
      const rule = rules[field];
      
      if (rule.required && !value) {
        errors[field] = `${field} is required`;
      }

      if (rule.pattern && !rule.pattern.test(value)) {
        errors[field] = rule.message || `${field} is invalid`;
      }

      if (rule.custom && !rule.custom(value)) {
        errors[field] = rule.message || `${field} is invalid`;
      }
    }
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors
  };
};