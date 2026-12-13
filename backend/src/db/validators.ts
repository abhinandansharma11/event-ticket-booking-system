/** Mongoose validator for counts and minor-unit amounts that must be whole numbers. */
export const wholeNumber = {
  validator: Number.isInteger,
  message: '{PATH} must be a whole number',
};
