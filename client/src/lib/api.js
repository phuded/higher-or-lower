export function api(url, options = {}) {
  return fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      ...(options.headers || {})
    }
  }).then(async (response) => {
    if (!response.ok) {
      const text = await response.text();
      const error = new Error(text);
      error.status = response.status;
      try { error.data = JSON.parse(text); } catch { error.data = null; }
      throw error;
    }
    if (response.status === 204) return null;
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  });
}

export function formBody(data) {
  const body = new URLSearchParams();
  Object.entries(data).forEach(([key, value]) => {
    if (Array.isArray(value)) {
      value.forEach((item) => body.append(`${key}[]`, item));
    } else {
      body.append(key, value);
    }
  });
  return body;
}
