export const normalizePlate = (value) => value.toUpperCase().replace(/[^A-Z0-9]/g, '');
