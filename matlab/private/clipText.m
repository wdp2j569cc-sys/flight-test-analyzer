function s = clipText(b)
if exist('OCTAVE_VERSION', 'builtin') > 0, java_matrix_autoconversion(true); end
bo = javaObject('java.io.ByteArrayOutputStream');
z = javaObject('java.util.zip.DeflaterOutputStream', bo);
z.write(typecast(b, 'int8')); z.close();
s = sprintf('FTA1Z:%d:%s', numel(b), char(javaMethod('getEncoder', 'java.util.Base64').encodeToString(bo.toByteArray())));
end
