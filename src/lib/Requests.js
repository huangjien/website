export function getValueByPath(data, path) {
  if (path === null || path === undefined) {
    return undefined;
  }
  if (path === "") {
    return data;
  }
  return path.split(".").reduce((obj, i) => obj?.[i], data);
}

export const getReadme = () => {
  return fetch("/api/about", {
    method: "GET",
  }).then((res) => {
    return res.text();
  });
};

export const getIssues = (includeComments = false) => {
  const endpoint = includeComments
    ? "/api/issues?includeComments=1"
    : "/api/issues";
  return fetch(endpoint, {
    method: "GET",
  }).then((res) => {
    return res.text();
  });
};

export const properties2Json = (propertiesString) => {
  if (!propertiesString) {
    return [];
  }

  const properties = propertiesString.split("\n");
  const propertiesJson = [];

  for (let i = 0; i < properties.length; i++) {
    const property = properties[i];
    if (!property) continue;

    const eqIndex = property.indexOf("=");

    if (eqIndex === -1) {
      propertiesJson.push({
        key: i,
        name: property.trim(),
        value: "",
      });
    } else {
      propertiesJson.push({
        key: i,
        name: property.slice(0, eqIndex).trim(),
        value: property.slice(eqIndex + 1).trim(),
      });
    }
  }

  return propertiesJson;
};
